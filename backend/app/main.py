from fastapi import FastAPI

app = FastAPI(title="Risotto Racing Coach api")


@app.get("/healthz")
def healthz() -> dict[str, str]:
    """Liveness (ADR-0007): answers without touching the database. Readiness is /readyz."""
    return {"status": "ok"}
