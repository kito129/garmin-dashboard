from collections.abc import Iterator
from datetime import datetime
from functools import lru_cache
from typing import Any, Self

import psycopg
from sqlalchemy import DateTime, Engine, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Session

from app.settings import get_settings


class DatabaseNotConfigured(RuntimeError):
    """DATABASE_URL is not set."""


class Base(DeclarativeBase):
    """The base of every context's models."""

    type_annotation_map = {str: Text, datetime: DateTime(timezone=True)}


def _drop_detail(error: psycopg.Error) -> None:
    if error.diag.message_detail:
        error.args = (error.diag.message_primary,)


class QuietCursor(psycopg.Cursor[Any]):
    """Keeps the row that Postgres quotes in an error's DETAIL line out of the error's text.

    It has to happen in the driver, because the database spans record the error before SQLAlchemy sees it.
    """

    def execute(self, *args: Any, **kwargs: Any) -> Self:
        try:
            return super().execute(*args, **kwargs)
        except psycopg.Error as error:
            _drop_detail(error)
            raise

    def executemany(self, *args: Any, **kwargs: Any) -> None:
        try:
            super().executemany(*args, **kwargs)
        except psycopg.Error as error:
            _drop_detail(error)
            raise


@lru_cache
def get_engine() -> Engine:
    url = get_settings().database_url
    if url is None:
        raise DatabaseNotConfigured("DATABASE_URL is not set")
    # A short connect timeout keeps /readyz fast when the database is down. hide_parameters keeps the bound values
    # out of SQL errors, and QuietCursor does the same for the values that Postgres itself quotes.
    return create_engine(
        url,
        pool_pre_ping=True,
        connect_args={"connect_timeout": 3, "cursor_factory": QuietCursor},
        hide_parameters=True,
    )


def get_session() -> Iterator[Session]:
    """One session, closed after use. The caller commits; what was not committed is rolled back."""
    with Session(get_engine()) as session:
        yield session
