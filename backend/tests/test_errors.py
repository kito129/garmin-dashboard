import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.contract import DomainError
from app.errors import install_error_handlers
from app.main import app as real_app

FIXTURE = Path(__file__).resolve().parents[2] / "openapi" / "error-parity.json"


class ParityBody(BaseModel):
    name: str


def parity_app() -> FastAPI:
    app = FastAPI()
    install_error_handlers(app)

    @app.post("/parity/body")
    def body(payload: ParityBody) -> dict[str, str]:  # pyright: ignore[reportUnusedFunction]
        return {"name": payload.name}

    @app.get("/parity/query")
    def query(count: int) -> dict[str, int]:  # pyright: ignore[reportUnusedFunction]
        return {"count": count}

    @app.post("/parity/busy")
    def busy() -> None:  # pyright: ignore[reportUnusedFunction]
        raise DomainError(409, "The coach is busy: another AI job", code="busy")

    @app.get("/parity/hint")
    def hint() -> None:  # pyright: ignore[reportUnusedFunction]
        raise DomainError(503, "Service unavailable", code="unavailable", hint="Try again in a minute.")

    @app.get("/parity/crash")
    def crash() -> None:  # pyright: ignore[reportUnusedFunction]
        raise RuntimeError("boom")

    return app


def test_error_parity_fixture() -> None:
    cases: list[dict[str, Any]] = json.loads(FIXTURE.read_text())["cases"]
    client = TestClient(parity_app(), raise_server_exceptions=False)
    for case in cases:
        request = case["request"]
        response = client.request(request["method"], request["path"], json=request.get("json"))
        assert (case["name"], response.status_code) == (case["name"], case["status"])
        assert (case["name"], response.json()) == (case["name"], case["body"])


def test_real_app_answers_unknown_paths_with_the_error_shape() -> None:
    response = TestClient(real_app).get("/nope")
    assert response.status_code == 404
    assert response.json() == {"error": "Not Found"}


def test_wrong_method_keeps_the_allow_header() -> None:
    response = TestClient(parity_app()).delete("/parity/body")
    assert response.headers["allow"] == "POST"
