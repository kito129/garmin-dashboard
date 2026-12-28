from collections.abc import Iterator
from datetime import datetime
from functools import lru_cache

from sqlalchemy import DateTime, Engine, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Session

from app.settings import get_settings


class DatabaseNotConfigured(RuntimeError):
    """DATABASE_URL is not set."""


class Base(DeclarativeBase):
    """The base of every context's models."""

    type_annotation_map = {str: Text, datetime: DateTime(timezone=True)}


@lru_cache
def get_engine() -> Engine:
    url = get_settings().database_url
    if url is None:
        raise DatabaseNotConfigured("DATABASE_URL is not set")
    # A short connect timeout keeps /readyz fast when the database is down. hide_parameters keeps the bound values
    # out of SQL errors, but the DETAIL line that Postgres adds can still carry some of them.
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3}, hide_parameters=True)


def get_session() -> Iterator[Session]:
    """One session, closed after use. The caller commits; what was not committed is rolled back."""
    with Session(get_engine()) as session:
        yield session
