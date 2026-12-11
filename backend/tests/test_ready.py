import pytest
from fastapi.testclient import TestClient


def test_readyz_ok_with_database(monkeypatch: pytest.MonkeyPatch, postgres_url: str, client: TestClient) -> None:
    monkeypatch.setenv("DATABASE_URL", postgres_url)
    response = client.get("/readyz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readyz_503_when_database_is_unreachable(monkeypatch: pytest.MonkeyPatch, client: TestClient) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@127.0.0.1:1/x")
    response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json() == {"error": "Database unavailable"}
    assert client.get("/healthz").status_code == 200


def test_readyz_503_when_database_url_is_unset(monkeypatch: pytest.MonkeyPatch, client: TestClient) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json() == {"error": "Database unavailable"}
