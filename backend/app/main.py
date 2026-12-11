import logging

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.db import DatabaseNotConfigured, get_engine
from app.settings import get_settings

logger = logging.getLogger(__name__)

app = FastAPI(title="Risotto Racing Coach api", version=get_settings().version)


@app.get("/healthz")
def healthz() -> dict[str, str]:
    """Liveness: answers without touching the database."""
    return {"status": "ok"}


@app.get("/readyz", response_model=None)
def readyz() -> dict[str, str] | JSONResponse:
    """Readiness: the database answers a SELECT 1."""
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
    except (DatabaseNotConfigured, SQLAlchemyError) as exc:
        # The class name only: the message can carry the database URL.
        logger.warning("Readiness check failed: %s", type(exc).__name__)
        return JSONResponse(status_code=503, content={"error": "Database unavailable"})
    return {"status": "ok"}
