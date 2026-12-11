from functools import lru_cache

from sqlalchemy import Engine, create_engine

from app.settings import get_settings


class DatabaseNotConfigured(RuntimeError):
    """DATABASE_URL is not set."""


@lru_cache
def get_engine() -> Engine:
    url = get_settings().database_url
    if url is None:
        raise DatabaseNotConfigured("DATABASE_URL is not set")
    # A short connect timeout keeps /readyz fast when the database is down.
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})
