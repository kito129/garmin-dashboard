from alembic import context
from sqlalchemy import Connection, create_engine

from app.settings import get_settings

config = context.config

# No models yet, so there is nothing to autogenerate against.
target_metadata = None


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connection = config.attributes.get("connection")
    if connection is not None:
        _run(connection)
        return
    url = get_settings().database_url
    if url is None:
        raise RuntimeError("DATABASE_URL is not set")
    engine = create_engine(url)
    try:
        with engine.connect() as new_connection:
            _run(new_connection)
    finally:
        engine.dispose()


if context.is_offline_mode():
    raise RuntimeError("Offline migrations are not supported")
run_migrations_online()
