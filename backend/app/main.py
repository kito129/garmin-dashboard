from fastapi import FastAPI

from app.settings import get_settings

app = FastAPI(title="Risotto Racing Coach api", version=get_settings().version)


@app.get("/healthz")
def healthz() -> dict[str, str]:
    """Liveness: answers without touching the database."""
    return {"status": "ok"}
