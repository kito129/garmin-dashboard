import logging

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.contract import ApiErrorBody
from app.db import DatabaseNotConfigured, get_engine
from app.errors import install_error_handlers
from app.identity.link_routes import router as link_router
from app.identity.origin import SameOriginWrites
from app.identity.routes import router as identity_router
from app.identity.settings_routes import router as settings_router
from app.logging import configure_logging
from app.sentry import init_sentry
from app.settings import get_settings
from app.version import router as version_router

configure_logging()
init_sentry(get_settings())
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Risotto Racing Coach api",
    version=get_settings().version,
    responses={"default": {"model": ApiErrorBody, "description": "Error"}},
)
install_error_handlers(app)
app.add_middleware(SameOriginWrites)
app.include_router(version_router)
app.include_router(identity_router)
app.include_router(link_router)
app.include_router(settings_router)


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
