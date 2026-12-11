import logging
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory

from app.db import get_engine
from app.settings import get_settings

logger = logging.getLogger(__name__)


def main() -> int:
    """Bring the database to this image's head revision.

    A database that is at a revision this image does not know (after a rollback to an older image) is left alone,
    because the older code can still run against the newer schema.
    """
    if get_settings().database_url is None:
        logger.error("DATABASE_URL is not set; nothing to migrate")
        return 1

    # The config path never depends on the working directory. env.py gets an open connection, so the database
    # URL and its password never go through configparser or into the config.
    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    script = ScriptDirectory.from_config(cfg)
    known = {revision.revision for revision in script.walk_revisions()}

    with get_engine().begin() as connection:
        current = MigrationContext.configure(connection).get_current_heads()
        unknown = sorted(head for head in current if head not in known)
        if unknown:
            logger.warning(
                "Database is at revision %s, which this image does not know (its head is %s); skipping migrations",
                ", ".join(unknown),
                ", ".join(script.get_heads()),
            )
            return 0

        cfg.attributes["connection"] = connection
        command.upgrade(cfg, "head")

    logger.info("Database is at revision %s", ", ".join(script.get_heads()))
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    sys.exit(main())
